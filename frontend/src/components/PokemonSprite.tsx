import { useState } from 'react';
import { getExternalPokeApiFallback, getFusionSpriteUrl, getSpriteUrl } from '../utils/sprites';

interface PokemonSpriteProps {
  speciesId: number;
  bodySpeciesId?: number | null;
  packId?: string;
  spriteSet?: string;
  isShiny?: boolean;
  alt: string;
  className?: string;
}

function PokemonSpriteInner({
  speciesId,
  primarySrc,
  isShiny,
  alt,
  className,
}: {
  speciesId: number;
  primarySrc: string;
  isShiny: boolean;
  alt: string;
  className: string;
}) {
  const [stage, setStage] = useState<'primary' | 'modern' | 'fallback'>('primary');
  const src =
    stage === 'fallback'
      ? getExternalPokeApiFallback(speciesId, isShiny)
      : stage === 'modern'
        ? getSpriteUrl(speciesId, isShiny, 'modern')
        : primarySrc;

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => {
        if (stage === 'primary') setStage('modern');
        else if (stage === 'modern') setStage('fallback');
      }}
      className={className}
    />
  );
}

export function PokemonSprite({
  speciesId,
  bodySpeciesId,
  packId,
  spriteSet,
  isShiny = false,
  alt,
  className = 'h-14 w-14 object-contain',
}: PokemonSpriteProps) {
  const isFused = bodySpeciesId != null && bodySpeciesId > 0;
  const primarySrc = isFused
    ? getFusionSpriteUrl(speciesId, bodySpeciesId, packId)
    : getSpriteUrl(speciesId, isShiny, spriteSet);

  return (
    <PokemonSpriteInner
      key={primarySrc}
      speciesId={speciesId}
      primarySrc={primarySrc}
      isShiny={isShiny}
      alt={alt}
      className={className}
    />
  );
}
