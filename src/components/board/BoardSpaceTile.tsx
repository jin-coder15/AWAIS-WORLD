import React from 'react';
import { Link2, Star } from 'lucide-react';
import { NORMAL_PLAYER_TOKENS, PROPERTY_GROUP_META } from '../../shared/awaisBoardData';
import { BoardPlayerState, BoardSpaceDefinition, PropertyOwnershipState } from '../../shared/types';
import {
  BoardTokenPiece,
  FreeParkingIllustration,
  GoIllustration,
  GoToJailIllustration,
  JailIllustration,
  RailwayIllustration,
  SurpriseQuestionIllustration,
  TaxIllustration,
  TreasureChestIllustration,
  UtilityIllustration,
} from './BoardIllustrations';

export function getGridPlacement(index: number): {
  row: number;
  col: number;
  edge: 'bottom' | 'left' | 'top' | 'right' | 'corner';
} {
  if (index === 0) return { row: 11, col: 11, edge: 'corner' };
  if (index > 0 && index < 10) return { row: 11, col: 11 - index, edge: 'bottom' };
  if (index === 10) return { row: 11, col: 1, edge: 'corner' };
  if (index > 10 && index < 20) return { row: 11 - (index - 10), col: 1, edge: 'left' };
  if (index === 20) return { row: 1, col: 1, edge: 'corner' };
  if (index > 20 && index < 30) return { row: 1, col: 1 + (index - 20), edge: 'top' };
  if (index === 30) return { row: 1, col: 11, edge: 'corner' };
  return { row: 1 + (index - 30), col: 11, edge: 'right' };
}

function getOwnerColor(owner: BoardPlayerState): string {
  if (owner.role === 'owner') return '#D97706';
  if (owner.role === 'admin') return '#DB2777';
  return NORMAL_PLAYER_TOKENS.find((t) => t.id === owner.tokenId)?.color || '#2563EB';
}

interface BoardSpaceTileProps {
  space: BoardSpaceDefinition;
  ownership?: PropertyOwnershipState;
  owner?: BoardPlayerState | null;
  seatedPlayers: BoardPlayerState[];
  hoppingSessionId?: string | null;
  isHighlighted?: boolean;
  onSelect: (space: BoardSpaceDefinition) => void;
}

export const BoardSpaceTile: React.FC<BoardSpaceTileProps> = ({
  space,
  ownership,
  owner,
  seatedPlayers,
  hoppingSessionId,
  isHighlighted = false,
  onSelect,
}) => {
  const pos = getGridPlacement(space.index);
  const groupMeta = space.group ? PROPERTY_GROUP_META[space.group] : null;
  const isCorner = pos.edge === 'corner';
  const ownerColor = owner ? getOwnerColor(owner) : null;

  const renderHousesBadge = () => {
    if (!ownership || ownership.houses <= 0) return null;
    if (ownership.houses === 5) {
      return (
        <span
          className="inline-flex items-center justify-center px-1 py-0.5 rounded-[3px] bg-red-600 text-white text-[8px] font-black leading-none shadow-xs"
          title="Hotel Built"
        >
          H
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5" title={`${ownership.houses} House(s)`}>
        {Array.from({ length: ownership.houses }).map((_, idx) => (
          <span
            key={idx}
            className="w-1.5 h-1.5 rounded-[1px] bg-emerald-600 border border-white/80 shadow-xs"
          />
        ))}
      </span>
    );
  };

  // Dedicated 4 Corner Tiles
  if (isCorner) {
    const jailedHere = space.index === 10 ? seatedPlayers.filter((p) => p.inJail) : [];
    const visitingHere = space.index === 10 ? seatedPlayers.filter((p) => !p.inJail) : seatedPlayers;

    return (
      <button
        type="button"
        onClick={() => onSelect(space)}
        style={{ gridRowStart: pos.row, gridColumnStart: pos.col }}
        className={`relative rounded sm:rounded-lg border transition-all duration-150 overflow-hidden flex flex-col items-center justify-between p-[2px] sm:p-1.5 text-center select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
          isHighlighted
            ? 'border-amber-500 bg-[#FFF8E6] ring-1 sm:ring-2 ring-amber-400/60 shadow-md z-10'
            : 'border-[#C8BEA8] bg-[#FCF9F2] hover:bg-[#FFFDF8]'
        }`}
      >
        {space.type === 'go' && (
          <>
            <span className="text-[5px] sm:text-[9px] font-extrabold tracking-tight sm:tracking-wide text-emerald-700 leading-none">
              +$200
            </span>
            <GoIllustration className="w-5 h-5 sm:w-11 sm:h-11" />
            <span className="text-[5px] sm:text-[8px] font-bold text-slate-600 leading-none">START</span>
          </>
        )}

        {space.type === 'jail' && (
          <>
            <div className="w-full flex items-center justify-between gap-0.5">
              <span className="text-[4.5px] sm:text-[7px] font-extrabold text-slate-600 leading-none">VISIT</span>
              <span className="text-[4.5px] sm:text-[7px] font-extrabold text-orange-700 leading-none">JAIL</span>
            </div>
            <div className="relative flex items-center justify-center">
              <JailIllustration className="w-4.5 h-4.5 sm:w-10 sm:h-10" />
              {jailedHere.length > 0 && (
                <div className="absolute inset-0 flex flex-wrap items-center justify-center gap-0.5 p-0.5 pointer-events-none">
                  {jailedHere.map((p) => (
                    <BoardTokenPiece
                      key={p.sessionId}
                      player={p}
                      boardTile
                      hopping={hoppingSessionId === p.sessionId}
                    />
                  ))}
                </div>
              )}
            </div>
            <span className="hidden sm:inline text-[8px] font-bold text-slate-700 leading-none">Just Visiting</span>
          </>
        )}

        {space.type === 'free_parking' && (
          <>
            <span className="text-[4.5px] sm:text-[8px] font-extrabold tracking-tight sm:tracking-wide text-teal-800 leading-none">
              FREE
            </span>
            <FreeParkingIllustration className="w-4.5 h-4.5 sm:w-10 sm:h-10" />
            <span className="text-[4.5px] sm:text-[8px] font-extrabold tracking-tight sm:tracking-wide text-teal-800 leading-none">
              PARK
            </span>
          </>
        )}

        {space.type === 'go_to_jail' && (
          <>
            <span className="text-[4.5px] sm:text-[8px] font-extrabold text-red-700 leading-none">GO TO</span>
            <GoToJailIllustration className="w-4.5 h-4.5 sm:w-10 sm:h-10" />
            <span className="text-[4.5px] sm:text-[8px] font-extrabold text-red-800 leading-none">JAIL</span>
          </>
        )}

        {visitingHere.length > 0 && (
          <div className="absolute inset-x-0.5 bottom-0.5 sm:inset-x-1 sm:bottom-1 flex flex-wrap gap-0.5 justify-center pointer-events-none">
            {visitingHere.map((p) => (
              <BoardTokenPiece
                key={p.sessionId}
                player={p}
                boardTile
                hopping={hoppingSessionId === p.sessionId}
              />
            ))}
          </div>
        )}
      </button>
    );
  }

  // Side Tiles (36 perimeter spaces)
  const colorBandOrder =
    pos.edge === 'top'
      ? 'order-last border-t border-black/15'
      : pos.edge === 'bottom'
      ? 'order-first border-b border-black/15'
      : 'order-first border-b border-black/15';

  // For left and right columns, position the color band on the inner edge facing the board center!
  const isVerticalCol = pos.edge === 'left' || pos.edge === 'right';

  const renderSpecialIcon = () => {
    if (space.type === 'community_chest') {
      return <TreasureChestIllustration className="w-3.5 h-3.5 sm:w-7 sm:h-7 mx-auto" />;
    }
    if (space.type === 'chance') {
      return <SurpriseQuestionIllustration className="w-3.5 h-3.5 sm:w-7 sm:h-7 mx-auto" />;
    }
    if (space.type === 'railway') {
      return <RailwayIllustration className="w-3 h-3 sm:w-6 sm:h-6 mx-auto" />;
    }
    if (space.type === 'utility') {
      return (
        <UtilityIllustration
          kind={space.index === 12 ? 'solar' : 'water'}
          className="w-3 h-3 sm:w-6 sm:h-6 mx-auto"
        />
      );
    }
    if (space.type === 'tax') {
      return <TaxIllustration className="w-3 h-3 sm:w-6 sm:h-6 mx-auto" />;
    }
    return null;
  };

  const displayTitle =
    space.type === 'community_chest'
      ? 'Treasure'
      : space.type === 'chance'
      ? 'Surprise'
      : space.name;

  return (
    <button
      type="button"
      onClick={() => onSelect(space)}
      style={{ gridRowStart: pos.row, gridColumnStart: pos.col }}
      className={`relative rounded-[3px] sm:rounded-[5px] border transition-all duration-150 overflow-hidden flex ${
        isVerticalCol ? (pos.edge === 'left' ? 'flex-row-reverse' : 'flex-row') : 'flex-col'
      } text-center select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
        ownership?.mortgaged
          ? 'bg-[#E6DFD1] border-[#B7AE9B] opacity-85'
          : isHighlighted
          ? 'bg-[#FFF8E6] border-amber-500 ring-1 sm:ring-2 ring-amber-400/60 shadow-md z-10'
          : 'bg-[#FCF9F2] border-[#C8BEA8] hover:bg-[#FFFDF8] hover:border-amber-600/70'
      }`}
      title={`${space.name}${space.price ? ` · $${space.price}` : ''}`}
    >
      {/* Group Color Strip facing the board interior */}
      {groupMeta && (
        <div
          style={{ backgroundColor: groupMeta.hex }}
          className={`shrink-0 flex items-center justify-center gap-0.5 ${
            isVerticalCol
              ? 'w-1.5 sm:w-3 h-full flex-col py-0.5'
              : `w-full h-1.5 sm:h-3 px-0.5 ${colorBandOrder}`
          }`}
        >
          <span className="hidden sm:inline-flex">{renderHousesBadge()}</span>
        </div>
      )}

      {/* Main Tile Content */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col items-center justify-between px-[1px] sm:px-1 py-[1px] sm:py-1">
        <div className="w-full flex items-center justify-center">
          <p className="text-[5px] sm:text-[9px] md:text-[10px] font-bold text-[#192230] leading-[1.05] sm:leading-[1.15] line-clamp-2 break-words">
            {displayTitle}
          </p>
        </div>

        {/* Special Space Artwork */}
        {space.type !== 'property' && <div className="my-auto">{renderSpecialIcon()}</div>}

        {/* Subtle Special Category Star/Link badge without crowding text */}
        {space.type === 'property' && space.specialCategory && (
          <div className="hidden sm:flex my-auto items-center justify-center">
            {space.specialCategory === 'favourite' ? (
              <Star className="w-3 h-3 text-amber-500 fill-amber-400" aria-label="Awais's Most Favourite Place" />
            ) : (
              <Link2 className="w-3 h-3 text-sky-600" aria-label="Best Linked Place" />
            )}
          </div>
        )}

        {/* Footer Price / Tax / Ownership Indicator */}
        <div className="w-full flex items-center justify-center gap-0.5 sm:gap-1 shrink-0">
          {space.price ? (
            <span className="font-mono text-[4.5px] sm:text-[9px] font-bold text-[#334155] leading-none">
              ${space.price}
            </span>
          ) : space.taxAmount ? (
            <span className="font-mono text-[4.5px] sm:text-[9px] font-bold text-red-700 leading-none">
              -${space.taxAmount}
            </span>
          ) : (
            <span className="h-1 sm:h-2.5" />
          )}

          {ownerColor && (
            <span
              className="w-1.5 h-1.5 sm:w-2.5 sm:h-2.5 rounded-full border border-white shadow-xs shrink-0"
              style={{ backgroundColor: ownerColor }}
              title={`Owned by ${owner?.username}`}
            />
          )}
        </div>
      </div>

      {/* Ownership Edge Highlight */}
      {ownerColor && (
        <div
          className="absolute top-0.5 right-0.5 w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full pointer-events-none"
          style={{ backgroundColor: ownerColor }}
        />
      )}

      {/* Seated Player Tokens (clustered cleanly without hiding each other) */}
      {seatedPlayers.length > 0 && (
        <div className="absolute inset-0 flex flex-wrap items-center justify-center gap-0.5 p-[1px] sm:p-0.5 pointer-events-none bg-black/5">
          {seatedPlayers.map((p) => (
            <BoardTokenPiece
              key={p.sessionId}
              player={p}
              boardTile
              hopping={hoppingSessionId === p.sessionId}
            />
          ))}
        </div>
      )}
    </button>
  );
};
