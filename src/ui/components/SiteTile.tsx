import { useState, type CSSProperties } from 'react';
import './SiteTile.css';

interface SiteTileProps {
  /** 'row' is the 28 px alias tile, 'header' the 18 px site group tile. */
  size: 'row' | 'header';
  letter: string;
  /** The hash colour behind the letter, or null for the grey surface (muted or no site). */
  colour: string | null;
  /** A saved site icon (a `data:image/png` URL), or null for the letter tile (O48, R141). */
  icon: string | null;
  /** The alias is disabled or deleted: the icon is greyed (O50) and the surface is grey (R39). */
  muted: boolean;
}

/** A style object that may carry the tile's custom property, without a type assertion. */
type TileStyle = CSSProperties & { '--tile-bg'?: string };

/**
 * The tile of a row and of the site group header (docs/design.md, Site tile): the letter on the hash
 * colour, or the saved site icon filling the tile on white. An icon that fails to decode falls
 * back to the letter. Decorative: the address and the heading carry the meaning.
 */
export function SiteTile({ size, letter, colour, icon, muted }: SiteTileProps) {
  // The failure belongs to one icon: a different icon tries again (adjusting state while
  // rendering, so the letter does not flash between the new icon and its first attempt).
  const [failedIcon, setFailedIcon] = useState<string | null>(null);
  const [lastIcon, setLastIcon] = useState(icon);
  if (lastIcon !== icon) {
    setLastIcon(icon);
    setFailedIcon(null);
  }

  if (icon !== null && failedIcon !== icon) {
    return (
      <span
        className="site-tile"
        data-size={size}
        data-icon="true"
        data-muted={muted}
        aria-hidden="true"
      >
        <img
          alt=""
          draggable="false"
          src={icon}
          onError={() => {
            setFailedIcon(icon);
          }}
        />
      </span>
    );
  }

  const style: TileStyle | undefined = colour === null ? undefined : { '--tile-bg': colour };
  return (
    <span
      className="site-tile"
      data-size={size}
      data-coloured={colour !== null}
      style={style}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}
