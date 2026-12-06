import React, { useState } from 'react';
import {
  BASE_MODULES,
  EVOLVED_MODULES,
  findMergeResult,
  META_MODULES,
  SLOT_UNLOCK_COSTS,
} from '../data/metaModules';
import { TOWER_LIST } from '../data/towers';
import type { GameEngine } from '../engine/GameEngine';
import { useGameStore } from '../store/gameStore';
import { TargetDomainBadges, TowerIcon } from './TowerIcons';

interface Props {
  engine: GameEngine | null;
}

type MergeSelection = { area: 'active' | 'passive' | 'inventory'; index: number; id: string } | null;

export const MetaWorkshop: React.FC<Props> = ({ engine }) => {
  const open = useGameStore((s) => s.metaModalOpen);
  const setOpen = useGameStore((s) => s.setMetaModalOpen);
  const meta = useGameStore((s) => s.meta);
  const [mergePick, setMergePick] = useState<MergeSelection>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open || !engine) return null;

  const refresh = () => engine.syncHudImmediate();

  const handleUnlock = (kind: 'active' | 'passive') => {
    const res = engine.meta.unlockSlot(kind);
    setStatusMsg(res.ok ? `Unlocked ${kind} slot!` : res.reason ?? 'Cannot unlock');
    refresh();
  };

  const handleBuy = (id: string) => {
    const res = engine.meta.buyModule(id);
    setStatusMsg(res.ok ? `Acquired ${META_MODULES[id].name}` : res.reason ?? 'Cannot buy');
    refresh();
  };

  const handleMergeClick = (area: 'active' | 'passive' | 'inventory', index: number, id: string) => {
    if (!mergePick) {
      setMergePick({ area, index, id });
      setStatusMsg(`Selected ${META_MODULES[id].name} — pick a compatible second chip to merge!`);
      return;
    }
    if (mergePick.area === area && mergePick.index === index) {
      setMergePick(null);
      setStatusMsg(null);
      return;
    }
    const res = engine.meta.mergeModules(
      { area: mergePick.area, index: mergePick.index },
      { area, index }
    );
    setMergePick(null);
    setStatusMsg(
      res.ok && res.evolved
        ? `EVOLVED: ${res.evolved.name}! Slot freed.`
        : res.reason ?? 'Incompatible pair'
    );
    refresh();
  };

  const nextActiveCost = SLOT_UNLOCK_COSTS[meta.activeSlotsUnlocked + 1];
  const nextPassiveCost = SLOT_UNLOCK_COSTS[meta.passiveSlotsUnlocked + 1];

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
          width: 'min(960px, 100%)',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: 0, color: '#00f0ff', fontSize: 18 }}>
              META-DECK WORKSHOP // EVOLUTIONS &amp; PIVOT
            </h2>
            <div style={{ fontSize: 12, color: '#a695c4' }}>
              Neon Shards: <strong style={{ color: '#ff4ecd' }}>{meta.shards}</strong> — Sell modules
              for 85% refund to free slots &amp; pivot builds, or merge pairs into Evolved Modules.
            </div>
          </div>
          <button
            onClick={() => setOpen(false)}
            style={{
              background: 'rgba(255, 42, 133, 0.25)',
              border: '1px solid #ff2a85',
              color: '#fff',
              borderRadius: 6,
              padding: '6px 14px',
              fontWeight: 700,
            }}
          >
            CLOSE
          </button>
        </div>

        {statusMsg && (
          <div
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              background: 'rgba(0, 240, 255, 0.14)',
              border: '1px solid #00f0ff',
              fontSize: 12,
              color: '#fff',
            }}
          >
            {statusMsg}
          </div>
        )}

        {/* Active & Passive Slots (1 -> 4) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 12 }}>
          {/* Active Slots */}
          <div style={{ background: 'rgba(255,255,255,0.03)', padding: 12, borderRadius: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong style={{ color: '#ff4ecd' }}>
                ACTIVE SLOTS ({meta.activeSlotsUnlocked}/4)
              </strong>
              {meta.activeSlotsUnlocked < 4 && (
                <button
                  onClick={() => handleUnlock('active')}
                  style={{
                    background: 'rgba(255, 78, 205, 0.2)',
                    border: '1px solid #ff4ecd',
                    color: '#fff',
                    borderRadius: 5,
                    padding: '4px 8px',
                    fontSize: 11,
                  }}
                >
                  Unlock Slot ({nextActiveCost} Shards)
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {meta.equippedActive.map((modId, idx) => {
                const mod = modId ? META_MODULES[modId] : null;
                const isPicked = mergePick?.area === 'active' && mergePick.index === idx;
                return (
                  <div
                    key={idx}
                    style={{
                      padding: 8,
                      borderRadius: 6,
                      border: `1px solid ${isPicked ? '#fff' : mod ? mod.color : 'rgba(255,255,255,0.16)'}`,
                      background: 'rgba(10, 6, 24, 0.8)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 12 }}>
                      <strong style={{ color: mod ? mod.color : '#807099' }}>
                        Slot {idx + 1}: {mod ? mod.name : 'EMPTY'}
                      </strong>
                      {mod && <div style={{ fontSize: 11, color: '#a695c4' }}>{mod.description}</div>}
                    </div>
                    {mod && (
                      <div style={{ display: 'flex', gap: 4 }}>
                        {mod.tier === 'base' ? (
                          <button
                            onClick={() => handleMergeClick('active', idx, mod.id)}
                            style={{ fontSize: 11, padding: '4px 7px', borderRadius: 4, border: '1px solid #00f0ff', background: 'rgba(0,240,255,0.15)', color: '#fff' }}
                          >
                            {isPicked ? 'Cancel' : 'Merge'}
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              engine.meta.unmergeModule({ area: 'active', index: idx });
                              refresh();
                            }}
                            style={{ fontSize: 11, padding: '4px 7px', borderRadius: 4, border: '1px solid #ffd166', background: 'rgba(255,209,102,0.15)', color: '#ffd166' }}
                          >
                            Split
                          </button>
                        )}
                        <button
                          onClick={() => {
                            const r = engine.meta.sellEquipped('active', idx);
                            setStatusMsg(`Sold ${mod.name} for +${r} Shards`);
                            refresh();
                          }}
                          style={{ fontSize: 11, padding: '4px 7px', borderRadius: 4, border: '1px solid #ff2a85', background: 'rgba(255,42,133,0.18)', color: '#ff8cc2' }}
                        >
                          Sell
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Passive Slots */}
          <div style={{ background: 'rgba(255,255,255,0.03)', padding: 12, borderRadius: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong style={{ color: '#00f0ff' }}>
                PASSIVE SLOTS ({meta.passiveSlotsUnlocked}/4)
              </strong>
              {meta.passiveSlotsUnlocked < 4 && (
                <button
                  onClick={() => handleUnlock('passive')}
                  style={{
                    background: 'rgba(0, 240, 255, 0.2)',
                    border: '1px solid #00f0ff',
                    color: '#fff',
                    borderRadius: 5,
                    padding: '4px 8px',
                    fontSize: 11,
                  }}
                >
                  Unlock Slot ({nextPassiveCost} Shards)
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {meta.equippedPassive.map((modId, idx) => {
                const mod = modId ? META_MODULES[modId] : null;
                const isPicked = mergePick?.area === 'passive' && mergePick.index === idx;
                return (
                  <div
                    key={idx}
                    style={{
                      padding: 8,
                      borderRadius: 6,
                      border: `1px solid ${isPicked ? '#fff' : mod ? mod.color : 'rgba(255,255,255,0.16)'}`,
                      background: 'rgba(10, 6, 24, 0.8)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 12 }}>
                      <strong style={{ color: mod ? mod.color : '#807099' }}>
                        Slot {idx + 1}: {mod ? mod.name : 'EMPTY'}
                      </strong>
                      {mod && <div style={{ fontSize: 11, color: '#a695c4' }}>{mod.description}</div>}
                    </div>
                    {mod && (
                      <div style={{ display: 'flex', gap: 4 }}>
                        {mod.tier === 'base' ? (
                          <button
                            onClick={() => handleMergeClick('passive', idx, mod.id)}
                            style={{ fontSize: 11, padding: '4px 7px', borderRadius: 4, border: '1px solid #00f0ff', background: 'rgba(0,240,255,0.15)', color: '#fff' }}
                          >
                            {isPicked ? 'Cancel' : 'Merge'}
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              engine.meta.unmergeModule({ area: 'passive', index: idx });
                              refresh();
                            }}
                            style={{ fontSize: 11, padding: '4px 7px', borderRadius: 4, border: '1px solid #ffd166', background: 'rgba(255,209,102,0.15)', color: '#ffd166' }}
                          >
                            Split
                          </button>
                        )}
                        <button
                          onClick={() => {
                            const r = engine.meta.sellEquipped('passive', idx);
                            setStatusMsg(`Sold ${mod.name} for +${r} Shards`);
                            refresh();
                          }}
                          style={{ fontSize: 11, padding: '4px 7px', borderRadius: 4, border: '1px solid #ff2a85', background: 'rgba(255,42,133,0.18)', color: '#ff8cc2' }}
                        >
                          Sell
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Inventory */}
        {meta.ownedModuleIds.length > 0 && (
          <div>
            <strong style={{ fontSize: 12, color: '#ffd166' }}>STORAGE INVENTORY</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
              {meta.ownedModuleIds.map((id, idx) => {
                const mod = META_MODULES[id];
                if (!mod) return null;
                const canMergeWithPick = mergePick ? Boolean(findMergeResult(mergePick.id, id)) : false;
                return (
                  <div
                    key={`${id}-${idx}`}
                    style={{
                      padding: 8,
                      borderRadius: 6,
                      border: `1px solid ${canMergeWithPick ? '#fff' : mod.color}`,
                      background: 'rgba(18, 10, 38, 0.9)',
                      fontSize: 11,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <strong style={{ color: mod.color }}>{mod.name}</strong>
                    <button
                      onClick={() => {
                        const slots =
                          mod.kind === 'active' ? meta.equippedActive : meta.equippedPassive;
                        const emptyIdx = slots.findIndex((slot) => slot === null);
                        engine.meta.equipFromInventory(idx, emptyIdx !== -1 ? emptyIdx : 0);
                        refresh();
                      }}
                      style={{ fontSize: 10, padding: '3px 6px', borderRadius: 4, border: '1px solid #34ffd2', background: 'transparent', color: '#34ffd2' }}
                    >
                      Equip
                    </button>
                    {mod.tier === 'base' && (
                      <button
                        onClick={() => handleMergeClick('inventory', idx, id)}
                        style={{ fontSize: 10, padding: '3px 6px', borderRadius: 4, border: '1px solid #00f0ff', background: 'transparent', color: '#00f0ff' }}
                      >
                        Merge
                      </button>
                    )}
                    <button
                      onClick={() => {
                        const r = engine.meta.sellInventory(idx);
                        setStatusMsg(`Sold ${mod.name} for +${r} Shards`);
                        refresh();
                      }}
                      style={{ fontSize: 10, padding: '3px 6px', borderRadius: 4, border: '1px solid #ff2a85', background: 'transparent', color: '#ff8cc2' }}
                    >
                      Sell
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tower Blueprints (Progressive Unlocks + Early Shard Unlock) */}
        <div>
          <strong style={{ fontSize: 12, color: '#ffd166' }}>
            TOWER BLUEPRINTS ({meta.unlockedTowers.length}/{TOWER_LIST.length} UNLOCKED)
          </strong>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
              gap: 8,
              marginTop: 6,
            }}
          >
            {TOWER_LIST.map((tw) => {
              const unlocked = meta.unlockedTowers.includes(tw.id);
              const tooltip = `${tw.name} (${tw.damageType.toUpperCase()}) — ${tw.description} ${tw.erosionNote}`;
              return (
                <div
                  key={tw.id}
                  title={tooltip}
                  style={{
                    padding: 8,
                    borderRadius: 6,
                    background: unlocked ? 'rgba(52, 255, 210, 0.08)' : 'rgba(18, 10, 38, 0.85)',
                    border: `1px solid ${unlocked ? tw.color : 'rgba(255,255,255,0.16)'}`,
                    fontSize: 11,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <TowerIcon towerId={tw.id} color={tw.color} size={22} />
                      <div>
                        <strong style={{ color: tw.color }}>{tw.name}</strong>
                        <div style={{ fontSize: 10, color: '#a695c4' }}>
                          {unlocked ? `READY · ${tw.damageType.toUpperCase()}` : tw.unlockHint}
                        </div>
                      </div>
                    </div>
                    {!unlocked && (
                      <button
                        onClick={() => {
                          const res = engine.meta.purchaseTowerUnlock(tw.id);
                          setStatusMsg(
                            res.ok ? `Unlocked ${tw.name}!` : res.reason ?? 'Need more Shards'
                          );
                          refresh();
                        }}
                        disabled={meta.shards < tw.unlockShardCost}
                        title={`Unlock ${tw.name} immediately for ${tw.unlockShardCost} Neon Shards`}
                        style={{
                          fontSize: 10,
                          padding: '4px 7px',
                          borderRadius: 4,
                          border: '1px solid #ffd166',
                          background: 'rgba(255, 209, 102, 0.16)',
                          color: '#ffd166',
                        }}
                      >
                        {tw.unlockShardCost}S
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <TargetDomainBadges def={tw} />
                  </div>
                  <div style={{ fontSize: 10, color: '#e9d8fd', lineHeight: 1.3 }}>
                    {tw.description}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Shop */}
        <div>
          <strong style={{ fontSize: 12, color: '#34ffd2' }}>MODULE SYNTHESIS SHOP</strong>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
              gap: 8,
              marginTop: 6,
            }}
          >
            {BASE_MODULES.map((m) => (
              <button
                key={m.id}
                onClick={() => handleBuy(m.id)}
                disabled={meta.shards < m.costShards}
                style={{
                  textAlign: 'left',
                  padding: 8,
                  borderRadius: 6,
                  background: 'rgba(18, 10, 38, 0.85)',
                  border: `1px solid ${meta.shards >= m.costShards ? m.color : 'rgba(255,255,255,0.14)'}`,
                  color: '#fff',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <strong style={{ color: m.color }}>{m.name}</strong>
                  <span style={{ color: '#ffd166' }}>{m.costShards}S</span>
                </div>
                <span style={{ fontSize: 10, color: '#a695c4', textTransform: 'uppercase' }}>
                  {m.kind}
                </span>
                <span style={{ fontSize: 11, color: '#e9d8fd' }}>{m.description}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Evolution Recipes */}
        <div>
          <strong style={{ fontSize: 12, color: '#ff4ecd' }}>EVOLUTION MERGE RECIPES</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8, marginTop: 6 }}>
            {EVOLVED_MODULES.map((ev) => (
              <div
                key={ev.id}
                style={{
                  padding: 8,
                  borderRadius: 6,
                  background: 'rgba(255, 78, 205, 0.08)',
                  border: `1px solid ${ev.color}`,
                  fontSize: 11,
                }}
              >
                <strong style={{ color: ev.color }}>{ev.name}</strong>{' '}
                <span style={{ color: '#a695c4' }}>
                  ({ev.recipe?.map((id) => META_MODULES[id]?.name).join(' + ')})
                </span>
                <div style={{ color: '#f3e8ff', marginTop: 2 }}>{ev.description}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
