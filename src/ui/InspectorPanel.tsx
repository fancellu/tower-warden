import React from 'react';
import { EVOLVED_TOWER_DEFS, getTowerDef, TARGET_PRIORITY_LABELS, TOWER_DEFS } from '../data/towers';
import type { GameEngine } from '../engine/GameEngine';
import { useGameStore } from '../store/gameStore';
import { TargetDomainBadges, TowerIcon } from './TowerIcons';

interface Props {
  engine: GameEngine | null;
}

export const InspectorPanel: React.FC<Props> = ({ engine }) => {
  const tw = useGameStore((s) => s.selectedTower);
  const enemy = useGameStore((s) => s.selectedEnemy);
  const tile = useGameStore((s) => s.selectedTile);
  const credits = useGameStore((s) => s.credits);

  if (!tw && !enemy && !tile) return null;

  if (enemy) {
    return (
      <div
        className="neon-panel"
        style={{
          position: 'fixed',
          right: 12,
          top: 96,
          width: 266,
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          zIndex: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ color: enemy.color, fontSize: 14 }}>
            {enemy.isBoss ? `BOSS // ${enemy.name}` : enemy.name}
          </strong>
          <span
            style={{
              fontSize: 10,
              padding: '2px 6px',
              borderRadius: 4,
              border: '1px solid rgba(255,255,255,0.25)',
              color: enemy.domain === 'air' ? '#4cf6ff' : '#ff8cc2',
              textTransform: 'uppercase',
            }}
          >
            {enemy.domain}
          </span>
        </div>

        <div style={{ fontSize: 12 }}>
          HP: <strong style={{ color: '#34ffd2' }}>{enemy.hp}</strong> / {enemy.maxHp}
        </div>
        <div style={{ height: 6, background: 'rgba(255,255,255,0.1)', borderRadius: 3 }}>
          <div
            style={{
              height: '100%',
              width: `${Math.max(2, (enemy.hp / Math.max(1, enemy.maxHp)) * 100)}%`,
              background: enemy.isBoss ? '#ffd166' : '#00f0ff',
              borderRadius: 3,
            }}
          />
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 4,
            fontSize: 11,
            background: 'rgba(255,255,255,0.04)',
            padding: 8,
            borderRadius: 6,
          }}
        >
          <span>Armor: {enemy.armor}</span>
          <span>Speed: {enemy.speed.toFixed(1)}</span>
          <span>Mass: {enemy.mass.toFixed(1)}</span>
          <span>Erosion: {enemy.erosionPower.toFixed(1)}x</span>
          <span>Fluid/s: {enemy.fluidDeposit.toFixed(2)}</span>
          <span>Weak: {enemy.weakness ?? 'None'}</span>
        </div>

        {enemy.resist && (
          <div style={{ fontSize: 11, color: '#ff7b29' }}>
            Resists: <strong style={{ textTransform: 'uppercase' }}>{enemy.resist}</strong>
          </div>
        )}
        {enemy.bossAbility && (
          <div style={{ fontSize: 11, color: '#ffd166' }}>
            Boss Ability: <strong>{enemy.bossAbility.replace('_', ' ').toUpperCase()}</strong>
          </div>
        )}
        {enemy.statuses.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {enemy.statuses.map((st, idx) => (
              <span
                key={idx}
                style={{
                  fontSize: 10,
                  padding: '2px 6px',
                  borderRadius: 4,
                  background: 'rgba(0, 240, 255, 0.16)',
                  border: '1px solid #00f0ff',
                }}
              >
                {st}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (tile && !tw) {
    const integrityPct = Math.round(tile.integrity * 100);
    const damaged = (tile.kind === 'wall' || tile.kind === 'ridge') && tile.integrity < 0.99;
    return (
      <div
        className="neon-panel"
        style={{
          position: 'fixed',
          right: 12,
          top: 96,
          width: 266,
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          zIndex: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ color: damaged ? '#ff2a85' : '#4cf6ff', fontSize: 14 }}>
            {tile.label}
          </strong>
          <span style={{ fontSize: 11, color: '#a695c4' }}>
            ({tile.x}, {tile.z})
          </span>
        </div>

        <div style={{ fontSize: 11, color: '#e9d8fd', lineHeight: 1.4 }}>{tile.hint}</div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 4,
            fontSize: 11,
            background: 'rgba(255,255,255,0.04)',
            padding: 8,
            borderRadius: 6,
          }}
        >
          <span>
            Integrity:{' '}
            <strong style={{ color: integrityPct < 70 ? '#ff2a85' : '#34ffd2' }}>
              {integrityPct}%
            </strong>
          </span>
          <span>
            Fluid:{' '}
            <strong style={{ color: tile.fluidDepth > 0.6 ? '#ff4ecd' : '#4cf6ff' }}>
              {tile.fluidDepth.toFixed(2)}
            </strong>
          </span>
          <span>Resin Coat: {Math.round(tile.resinCoat * 100)}%</span>
          <span>
            Shield: {tile.barrierMaxHp > 0 ? `${tile.barrierHp}/${tile.barrierMaxHp}` : 'None'}
          </span>
        </div>
      </div>
    );
  }

  if (!tw) return null;
  const def = getTowerDef(tw.towerId);
  const fromNames = def.evolvedFrom?.map((id) => TOWER_DEFS[id].name.split(' ')[0]).join(' + ');

  return (
    <div
      className="neon-panel"
      style={{
        position: 'fixed',
        right: 12,
        top: 96,
        width: 266,
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        zIndex: 12,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <TowerIcon towerId={tw.towerId} color={def.color} size={24} />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <strong style={{ color: def.color, fontSize: 14 }}>
              {tw.name} {tw.evolved ? '' : `[T${tw.tier + 1}]`}
            </strong>
            {tw.evolved && (
              <span style={{ fontSize: 10, color: '#ffd166', letterSpacing: 0.5 }}>EVOLVED // {fromNames}</span>
            )}
          </div>
        </div>
        {tw.disabledTimer > 0 && (
          <span style={{ color: '#ff2a85', fontSize: 11, fontWeight: 700 }}>
            EMP {tw.disabledTimer.toFixed(1)}s
          </span>
        )}
      </div>

      <TargetDomainBadges def={def} />

      <div style={{ fontSize: 11, color: '#a695c4', lineHeight: 1.35 }}>{def.description}</div>
      <div style={{ fontSize: 11, color: '#34ffd2' }}>{def.erosionNote}</div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 4,
          fontSize: 12,
          background: 'rgba(255,255,255,0.04)',
          padding: 8,
          borderRadius: 6,
        }}
      >
        <span>Range: {tw.range.toFixed(1)}</span>
        <span>Dmg: {tw.damage}</span>
        <span>Kills: {tw.kills}</span>
        <span>Total: {tw.damageDealt}</span>
      </div>

      {tw.shieldMaxHp !== undefined && (
        <div style={{ fontSize: 12, color: '#00ffd5' }}>
          Shield HP: {tw.shieldHp} / {tw.shieldMaxHp}
        </div>
      )}

      {tw.fusions.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 10, color: '#a695c4', letterSpacing: 0.6 }}>
            FUSION {tw.tier < 2 ? '// reach T3, then pair with an adjacent T3' : '// pair with an adjacent T3'}
          </div>
          {tw.fusions.map((f) => {
            const evo = EVOLVED_TOWER_DEFS[f.result];
            const partner = TOWER_DEFS[f.partner];
            const ready = f.status === 'ready' && f.partnerTowerId !== null;
            const affordable = credits >= f.cost;
            return (
              <div
                key={f.result}
                title={`${evo.name}: ${evo.description}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '5px 6px',
                  borderRadius: 6,
                  background: ready ? `${evo.color}1f` : 'rgba(255,255,255,0.03)',
                  border: `1px solid ${ready ? evo.color : 'rgba(255,255,255,0.1)'}`,
                  opacity: ready ? 1 : 0.72,
                }}
              >
                <TowerIcon towerId={f.result} color={evo.color} size={20} />
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
                  <strong style={{ fontSize: 11, color: evo.color }}>{evo.name}</strong>
                  <span style={{ fontSize: 10, color: '#a695c4' }}>
                    + {f.status === 'needs_partner' || f.status === 'needs_tier' ? 'T3 ' : ''}
                    {partner.name}
                  </span>
                </div>
                {ready && (
                  <button
                    onClick={() => engine?.fuseSelectedTower(f.partnerTowerId!)}
                    disabled={!affordable}
                    style={{
                      background: affordable ? `linear-gradient(135deg, ${evo.color}, #7209b7)` : 'rgba(255,255,255,0.05)',
                      border: `1px solid ${affordable ? '#fff' : 'rgba(255,255,255,0.2)'}`,
                      color: affordable ? '#fff' : '#8b7ca8',
                      borderRadius: 5,
                      padding: '4px 7px',
                      fontSize: 11,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    FUSE {f.cost}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tw.towerId !== 'hardlight' && tw.towerId !== 'mobius' && tw.towerId !== 'chrono' && (
        <button
          onClick={() => engine?.cycleSelectedPriority()}
          style={{
            background: 'rgba(0, 240, 255, 0.14)',
            border: '1px solid #00f0ff',
            color: '#fff',
            borderRadius: 6,
            padding: '6px 10px',
            fontSize: 12,
            textAlign: 'left',
          }}
        >
          Target [T]: <strong>{TARGET_PRIORITY_LABELS[tw.priority]}</strong>
        </button>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <button
          onClick={() => engine?.upgradeSelectedTower()}
          disabled={tw.upgradeCost === null || credits < tw.upgradeCost}
          style={{
            flex: 1,
            background:
              tw.upgradeCost !== null && credits >= tw.upgradeCost
                ? 'rgba(52, 255, 210, 0.22)'
                : 'rgba(255,255,255,0.05)',
            border: '1px solid #34ffd2',
            color: '#fff',
            borderRadius: 6,
            padding: '6px 8px',
            fontSize: 12,
          }}
        >
          {tw.upgradeCost !== null ? `Upgrade [U] (${tw.upgradeCost})` : tw.evolved ? 'EVOLVED' : 'MAX TIER'}
        </button>

        <button
          onClick={() => engine?.sellSelectedTower()}
          style={{
            background: 'rgba(255, 42, 133, 0.2)',
            border: '1px solid #ff2a85',
            color: '#ff8cc2',
            borderRadius: 6,
            padding: '6px 10px',
            fontSize: 12,
          }}
        >
          Sell [S] (+{tw.sellRefund})
        </button>
      </div>
    </div>
  );
};
