import type { CartoonCharacterSpec, CartoonHairStyle, CartoonSpecies } from '../shared/types.ts';

interface CartoonCharacterSvgProps {
  character: CartoonCharacterSpec;
  size?: number;
  className?: string;
}

export function CartoonCharacterSvg({
  character,
  size = 88,
  className = '',
}: CartoonCharacterSvgProps) {
  const species: CartoonSpecies = character.species || 'human';
  const hairStyle: CartoonHairStyle = character.hairStyle || 'spiky';
  const buildScaleX =
    character.bodyBuild === 'broad' ? 1.14 : character.bodyBuild === 'slim' ? 0.88 : 1;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 130"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label={`${character.name} preview`}
    >
      <defs>
        <radialGradient id={`bg-${character.id}`} cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#030706" stopOpacity="0.95" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="116" height="126" rx="18" fill={`url(#bg-${character.id})`} stroke="#1e293b" strokeWidth="2" />

      {/* Ground shadow */}
      <ellipse cx="60" cy="116" rx="26" ry="5" fill="#000000" fillOpacity="0.45" />

      {/* Legs */}
      <rect x="46" y="88" width="10" height="24" rx="5" fill={character.pantsColor} stroke="#14111f" strokeWidth="2" />
      <rect x="64" y="88" width="10" height="24" rx="5" fill={character.pantsColor} stroke="#14111f" strokeWidth="2" />

      {/* Torso */}
      <g transform={`translate(60, 0) scale(${buildScaleX}, 1) translate(-60, 0)`}>
        <rect x="40" y="60" width="40" height="34" rx="10" fill={character.shirtColor} stroke="#14111f" strokeWidth="2.2" />
        {character.accessory === 'scarf' && (
          <rect x="43" y="59" width="34" height="8" rx="4" fill={character.accentColor} stroke="#14111f" strokeWidth="1.6" />
        )}
        {species === 'robot' && (
          <circle cx="60" cy="76" r="6" fill={character.accentColor} stroke="#14111f" strokeWidth="1.6" />
        )}
      </g>

      {/* Arms */}
      <rect x="30" y="63" width="9" height="24" rx="4.5" fill={species === 'human' ? character.shirtColor : character.skinTone} stroke="#14111f" strokeWidth="2" />
      <rect x="81" y="63" width="9" height="24" rx="4.5" fill={species === 'human' ? character.shirtColor : character.skinTone} stroke="#14111f" strokeWidth="2" />

      {/* Species Back Details */}
      {species === 'lion' && (
        <circle cx="60" cy="38" r="24" fill="#b45309" stroke="#14111f" strokeWidth="2.2" />
      )}
      {species === 'elephant' && (
        <>
          <ellipse cx="36" cy="40" rx="11" ry="15" fill="#94a3b8" stroke="#14111f" strokeWidth="2" />
          <ellipse cx="84" cy="40" rx="11" ry="15" fill="#94a3b8" stroke="#14111f" strokeWidth="2" />
        </>
      )}
      {species === 'dog' && (
        <>
          <ellipse cx="38" cy="42" rx="7" ry="13" fill={character.hairColor} stroke="#14111f" strokeWidth="2" />
          <ellipse cx="82" cy="42" rx="7" ry="13" fill={character.hairColor} stroke="#14111f" strokeWidth="2" />
        </>
      )}
      {species === 'bird' && (
        <>
          <ellipse cx="34" cy="73" rx="10" ry="17" transform="rotate(18 34 73)" fill={character.accentColor} stroke="#14111f" strokeWidth="2" />
          <ellipse cx="86" cy="73" rx="10" ry="17" transform="rotate(-18 86 73)" fill={character.accentColor} stroke="#14111f" strokeWidth="2" />
        </>
      )}
      {species === 'monkey' && (
        <>
          <circle cx="36" cy="37" r="9" fill={character.shirtColor} stroke="#14111f" strokeWidth="2" />
          <circle cx="84" cy="37" r="9" fill={character.shirtColor} stroke="#14111f" strokeWidth="2" />
          <circle cx="36" cy="37" r="4.5" fill={character.accentColor} />
          <circle cx="84" cy="37" r="4.5" fill={character.accentColor} />
          <path d="M80 86 Q104 82 96 58" stroke={character.shirtColor} strokeWidth="5" strokeLinecap="round" fill="none" />
        </>
      )}
      {species === 'deer' && (
        <>
          <path d="M48 20 L40 6 M44 13 L35 12" stroke="#fef3c7" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M72 20 L80 6 M76 13 L85 12" stroke="#fef3c7" strokeWidth="3.2" strokeLinecap="round" />
          <ellipse cx="39" cy="27" rx="8" ry="4" transform="rotate(-24 39 27)" fill={character.shirtColor} stroke="#14111f" strokeWidth="1.8" />
          <ellipse cx="81" cy="27" rx="8" ry="4" transform="rotate(24 81 27)" fill={character.shirtColor} stroke="#14111f" strokeWidth="1.8" />
        </>
      )}

      {/* Head */}
      {species === 'robot' ? (
        <>
          <line x1="60" y1="18" x2="60" y2="10" stroke="#14111f" strokeWidth="2.4" />
          <circle cx="60" cy="9" r="3.8" fill={character.accentColor} stroke="#14111f" strokeWidth="1.6" />
          <rect x="41" y="18" width="38" height="38" rx="10" fill={character.skinTone} stroke="#14111f" strokeWidth="2.2" />
        </>
      ) : (
        <circle cx="60" cy="38" r="20" fill={character.skinTone} stroke="#14111f" strokeWidth="2.2" />
      )}

      {/* Hair / Hat / Turban / Crown */}
      {species === 'human' && hairStyle === 'spiky' && (
        <path d="M40 34 L46 15 L55 21 L62 12 L71 21 L80 34 Q60 25 40 34 Z" fill={character.hairColor} stroke="#14111f" strokeWidth="2" />
      )}
      {species === 'human' && hairStyle === 'turban' && (
        <>
          <ellipse cx="60" cy="22" rx="22" ry="10" fill={character.accentColor} stroke="#14111f" strokeWidth="2" />
          <circle cx="64" cy="20" r="3.5" fill="#f43f5e" stroke="#14111f" strokeWidth="1.5" />
        </>
      )}
      {species === 'human' && (hairStyle === 'crown' || character.accessory === 'crown') && (
        <path d="M45 24 L47 9 L55 16 L60 7 L65 16 L73 9 L75 24 Z" fill="#fbbf24" stroke="#14111f" strokeWidth="2" />
      )}
      {species === 'human' && hairStyle === 'cap' && (
        <>
          <path d="M40 30 A20 18 0 0 1 80 30 Z" fill={character.accentColor} stroke="#14111f" strokeWidth="2" />
          <rect x="54" y="27" width="30" height="5" rx="2.5" fill={character.accentColor} stroke="#14111f" strokeWidth="1.8" />
        </>
      )}
      {species === 'human' && hairStyle === 'wig' && (
        <path d="M39 34 A21 20 0 0 1 81 34" fill="#f1f5f9" stroke="#14111f" strokeWidth="2.2" />
      )}
      {species === 'human' && (hairStyle === 'ponytail' || hairStyle === 'bob') && (
        <>
          <path d="M40 33 A20 19 0 0 1 80 33" fill={character.hairColor} stroke="#14111f" strokeWidth="2" />
          {hairStyle === 'ponytail' && (
            <ellipse cx="37" cy="40" rx="5" ry="11" fill={character.hairColor} stroke="#14111f" strokeWidth="1.8" />
          )}
        </>
      )}

      {/* Eyes */}
      <circle cx="53" cy="36" r="3.6" fill="#ffffff" stroke="#14111f" strokeWidth="1.5" />
      <circle cx="67" cy="36" r="3.6" fill="#ffffff" stroke="#14111f" strokeWidth="1.5" />
      <circle cx="54" cy="36" r="1.8" fill="#14111f" />
      <circle cx="68" cy="36" r="1.8" fill="#14111f" />

      {/* Glasses */}
      {character.accessory === 'glasses' && (
        <>
          <rect x="47" y="32" width="11" height="8" rx="2" stroke="#0f172a" strokeWidth="1.8" />
          <rect x="62" y="32" width="11" height="8" rx="2" stroke="#0f172a" strokeWidth="1.8" />
          <line x1="58" y1="36" x2="62" y2="36" stroke="#0f172a" strokeWidth="1.8" />
        </>
      )}

      {/* Mustache */}
      {character.accessory === 'mustache' && (
        <>
          <ellipse cx="55" cy="43" rx="5" ry="2.2" fill={character.hairColor} />
          <ellipse cx="65" cy="43" rx="5" ry="2.2" fill={character.hairColor} />
        </>
      )}

      {/* Elephant Trunk / Bird Beak / Dog Nose */}
      {species === 'elephant' && (
        <path d="M62 40 Q76 44 71 57" stroke="#94a3b8" strokeWidth="6" strokeLinecap="round" fill="none" />
      )}
      {species === 'bird' && (
        <polygon points="60,39 74,43 60,47" fill="#f59e0b" stroke="#14111f" strokeWidth="1.6" />
      )}
      {species === 'dog' && (
        <ellipse cx="60" cy="42" rx="4.5" ry="3.2" fill="#14111f" />
      )}
      {(species === 'monkey' || species === 'deer') && (
        <>
          <ellipse cx="60" cy="44" rx="11" ry="7" fill={character.accentColor} />
          <ellipse cx="60" cy="41" rx="4" ry="2.6" fill="#14111f" />
        </>
      )}

      {/* Smile */}
      <path d="M53 47 Q60 53 67 47" stroke="#14111f" strokeWidth="2.2" strokeLinecap="round" fill="none" />
    </svg>
  );
}
