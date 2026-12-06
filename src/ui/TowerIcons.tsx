import React from 'react';
import type { TowerDef, TowerId } from '../data/towers';

interface TowerIconProps {
  towerId: TowerId;
  color: string;
  size?: number;
}

export const TowerIcon: React.FC<TowerIconProps> = ({ towerId, color, size = 26 }) => {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 32 32',
    fill: 'none',
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    style: { filter: `drop-shadow(0 0 4px ${color}88)`, flexShrink: 0 },
  };

  if (towerId === 'cryo') {
    // Ice crystal snowflake spire
    return (
      <svg {...common}>
        <path d="M16 3v26M5 9.5l22 13M27 9.5L5 22.5" />
        <path d="M12.5 6.5L16 10l3.5-3.5M12.5 25.5L16 22l3.5 3.5" />
        <polygon points="16,11 20.5,16 16,21 11.5,16" fill={`${color}33`} />
      </svg>
    );
  }
  if (towerId === 'resin') {
    // Viscous synth-resin vat + droplet
    return (
      <svg {...common}>
        <path d="M16 4c4 5.5 7 9 7 13a7 7 0 1 1-14 0c0-4 3-7.5 7-13z" fill={`${color}33`} />
        <path d="M9 26h14" />
        <circle cx="13.5" cy="17.5" r="1.5" fill="#fff" stroke="none" />
      </svg>
    );
  }
  if (towerId === 'napalm') {
    // Plasma flame prism
    return (
      <svg {...common}>
        <path
          d="M16 4c2.5 4 6 6.5 6 11.5a6 6 0 1 1-12 0c0-2.5 1-4.5 2.5-6.5.5 2 1.8 2.8 2.5 2.8C15.5 9.5 15 6.5 16 4z"
          fill={`${color}44`}
        />
        <polygon points="9,24 16,28 23,24" />
      </svg>
    );
  }
  if (towerId === 'tesla') {
    // High-voltage lightning coil
    return (
      <svg {...common}>
        <polygon points="18,3 8,17 15,17 13,29 24,14 17,14" fill={`${color}44`} />
      </svg>
    );
  }
  if (towerId === 'malware') {
    // Bio-digital viral injector
    return (
      <svg {...common}>
        <circle cx="16" cy="16" r="5" fill={`${color}33`} />
        <path d="M16 4v7M16 21v7M4 16h7M21 16h7M7.5 7.5l4.8 4.8M19.7 19.7l4.8 4.8M24.5 7.5l-4.8 4.8M12.3 19.7l-4.8 4.8" />
      </svg>
    );
  }
  if (towerId === 'hardlight') {
    // Hex hardlight barrier shield
    return (
      <svg {...common}>
        <path d="M16 4l10 4.5v7.5c0 6.2-4.2 10.6-10 12.5C10.2 26.6 6 22.2 6 16V8.5L16 4z" fill={`${color}33`} />
        <path d="M11 15l3.5 3.5L21 12" />
      </svg>
    );
  }
  if (towerId === 'warp') {
    // Dimensional warp gate rings
    return (
      <svg {...common}>
        <ellipse cx="16" cy="16" rx="11" ry="6.5" transform="rotate(-25 16 16)" />
        <ellipse cx="16" cy="16" rx="11" ry="6.5" transform="rotate(25 16 16)" />
        <circle cx="16" cy="16" r="3.2" fill={color} />
      </svg>
    );
  }
  // aegis
  return (
    <svg {...common}>
      <path d="M4 16s4.5-7 12-7 12 7 12 7-4.5 7-12 7-12-7-12-7z" fill={`${color}33`} />
      <circle cx="16" cy="16" r="3.5" fill={color} />
      <path d="M16 3v3M16 26v3" />
    </svg>
  );
};

interface DomainBadgeProps {
  def: TowerDef;
  compact?: boolean;
}

export const TargetDomainBadges: React.FC<DomainBadgeProps> = ({ def, compact = false }) => {
  const iconSize = compact ? 12 : 14;

  if (!def.canHitGround && !def.canHitAir) {
    return (
      <span
        title="Lane Barrier: Blocks Ground Fluid & Reroutes Swarms"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 3,
          padding: compact ? '1px 4px' : '2px 6px',
          borderRadius: 4,
          background: 'rgba(0, 255, 213, 0.14)',
          border: '1px solid rgba(0, 255, 213, 0.45)',
          color: '#00ffd5',
          fontSize: compact ? 9 : 10,
          fontWeight: 700,
        }}
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M8 2l5 2.2v4c0 3.2-2.1 5.3-5 6.3-2.9-1-5-3.1-5-6.3v-4L8 2z" />
        </svg>
        {!compact && <span>BARRIER</span>}
      </span>
    );
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
      {def.canHitGround && (
        <span
          title="Targets Ground Units"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            padding: compact ? '1px 4px' : '2px 6px',
            borderRadius: 4,
            background: 'rgba(255, 170, 43, 0.15)',
            border: '1px solid rgba(255, 170, 43, 0.5)',
            color: '#ffd166',
            fontSize: compact ? 9 : 10,
            fontWeight: 700,
          }}
        >
          <svg width={iconSize} height={iconSize} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M2 12h12M4 9.5l3-4 2.5 2.5 2.5-3 2 4.5" />
          </svg>
          {!compact && <span>GND</span>}
        </span>
      )}

      {def.canHitAir && (
        <span
          title="Targets Air Units"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            padding: compact ? '1px 4px' : '2px 6px',
            borderRadius: 4,
            background: 'rgba(76, 246, 255, 0.16)',
            border: '1px solid rgba(76, 246, 255, 0.55)',
            color: '#4cf6ff',
            fontSize: compact ? 9 : 10,
            fontWeight: 700,
          }}
        >
          <svg width={iconSize} height={iconSize} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M8 2l2.5 4.5 4 2-4 1.5L8 14 5.5 10l-4-1.5 4-2L8 2z" />
          </svg>
          {!compact && <span>AIR</span>}
        </span>
      )}

      {def.canDetectCloak && (
        <span
          title="Reveals Cloaked Bosses (ShadeBorn)"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            padding: compact ? '1px 4px' : '2px 6px',
            borderRadius: 4,
            background: 'rgba(255, 78, 205, 0.18)',
            border: '1px solid rgba(255, 78, 205, 0.55)',
            color: '#ff8cc2',
            fontSize: compact ? 9 : 10,
            fontWeight: 700,
          }}
        >
          <svg width={iconSize} height={iconSize} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M2 8s2.5-4 6-4 6 4 6 4-2.5 4-6 4-6-4-6-4z" />
            <circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none" />
          </svg>
          {!compact && <span>DET</span>}
        </span>
      )}
    </span>
  );
};
