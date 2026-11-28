import React from 'react';
import { Building2, Home, Link2, ShieldAlert, Star, X } from 'lucide-react';
import { PROPERTY_GROUP_META } from '../../shared/awaisBoardData';
import { BoardPlayerState, BoardSpaceDefinition, PropertyOwnershipState } from '../../shared/types';
import {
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

interface PropertyDetailsModalProps {
  space: BoardSpaceDefinition | null;
  ownership?: PropertyOwnershipState;
  owner?: BoardPlayerState | null;
  canManage: boolean;
  onClose: () => void;
  onAction: (payload: Record<string, any>, fx?: 'coin' | 'tap') => void;
}

export const PropertyDetailsModal: React.FC<PropertyDetailsModalProps> = ({
  space,
  ownership,
  owner,
  canManage,
  onClose,
  onAction,
}) => {
  if (!space) return null;

  const groupMeta = space.group ? PROPERTY_GROUP_META[space.group] : null;
  const isFavourite = space.specialCategory === 'favourite';
  const isBestLinked = space.specialCategory === 'best_linked';

  const renderSpaceIllustration = () => {
    switch (space.type) {
      case 'go':
        return <GoIllustration className="w-12 h-12" />;
      case 'community_chest':
        return <TreasureChestIllustration className="w-12 h-12" open />;
      case 'chance':
        return <SurpriseQuestionIllustration className="w-12 h-12" />;
      case 'jail':
        return <JailIllustration className="w-12 h-12" />;
      case 'free_parking':
        return <FreeParkingIllustration className="w-12 h-12" />;
      case 'go_to_jail':
        return <GoToJailIllustration className="w-12 h-12" />;
      case 'railway':
        return <RailwayIllustration className="w-10 h-10" />;
      case 'utility':
        return <UtilityIllustration kind={space.index === 12 ? 'solar' : 'water'} className="w-10 h-10" />;
      case 'tax':
        return <TaxIllustration className="w-10 h-10" />;
      default:
        return null;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#FCF9F2] text-[#18202C] border-2 border-[#C8BEA8] overflow-hidden shadow-2xl card-reveal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Deed Header Band */}
        <div
          style={{
            backgroundColor: groupMeta ? groupMeta.hex : '#1B2432',
          }}
          className="px-5 py-4 text-white flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider opacity-90">
              {groupMeta
                ? groupMeta.name
                : space.type === 'community_chest'
                ? 'Treasure Card Space'
                : space.type === 'chance'
                ? 'Surprise Card Space'
                : space.type.replace(/_/g, ' ')}
            </p>
            <h3 className="font-display text-2xl font-extrabold leading-tight truncate">
              {space.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-black/20 hover:bg-black/35 text-white transition-colors shrink-0"
            aria-label="Close property details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Special Captions (Only in Details Popup, never cramped on small tiles!) */}
          {isFavourite && (
            <div className="rounded-xl bg-amber-100/90 border border-amber-300 px-3.5 py-2.5 flex items-center gap-2.5">
              <Star className="w-4 h-4 text-amber-600 fill-amber-500 shrink-0" />
              <p className="text-xs font-bold text-amber-900">
                Awais&apos;s Most Favourite Places
              </p>
            </div>
          )}

          {isBestLinked && (
            <div className="rounded-xl bg-sky-100/80 border border-sky-300 px-3.5 py-2.5 flex items-center gap-2.5">
              <Link2 className="w-4 h-4 text-sky-700 shrink-0" />
              <p className="text-xs font-bold text-sky-900">Best Linked Places</p>
            </div>
          )}

          {/* Special Space Summary */}
          {space.type !== 'property' && (
            <div className="flex items-center gap-4 rounded-xl bg-white/80 border border-[#DFD7C5] p-3.5">
              <div className="shrink-0">{renderSpaceIllustration()}</div>
              <div className="text-xs text-slate-700 leading-relaxed">
                {space.type === 'go' && 'Pass or land on GO to collect $200 salary from the Bank.'}
                {space.type === 'community_chest' &&
                  'Draw a Treasure Chest card for golden rewards, civic bonuses, or treasury audits.'}
                {space.type === 'chance' &&
                  'Draw a Surprise card for express dispatches, grants, or sudden detours.'}
                {space.type === 'jail' &&
                  'Visitors pass safely. Detained players must roll doubles, pay $50 bail, or use a pass.'}
                {space.type === 'free_parking' &&
                  'A peaceful resting stop with no fees or rent owed.'}
                {space.type === 'go_to_jail' &&
                  'Proceed directly to Jail without passing GO or collecting $200.'}
                {space.type === 'tax' &&
                  `Pay $${space.taxAmount || 100} directly to the Bank Treasury.`}
                {space.type === 'railway' &&
                  'Transport hub! Rent scales from $25 up to $200 depending on how many terminals you own.'}
                {space.type === 'utility' &&
                  'Essential infrastructure! Rent equals 4× dice roll (or 10× if both utilities are owned).'}
              </div>
            </div>
          )}

          {/* Deed Valuation & Ownership */}
          {space.price && (
            <div className="rounded-xl bg-white border border-[#DFD7C5] p-4 space-y-2.5 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-600 font-medium">Purchase Price</span>
                <span className="font-mono text-sm font-extrabold text-slate-900">${space.price}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-600 font-medium">Current Owner</span>
                <span className="font-bold text-slate-900">
                  {owner ? owner.username : 'Unowned (Bank)'}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-600 font-medium">Mortgage Status</span>
                <span
                  className={`font-bold flex items-center gap-1 ${
                    ownership?.mortgaged ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {ownership?.mortgaged && <ShieldAlert className="w-3.5 h-3.5" />}
                  <span>
                    {ownership?.mortgaged
                      ? `Mortgaged (Pay $${Math.ceil((space.mortgageValue || 0) * 1.1)} to redeem)`
                      : `Active · Mortgage Value $${space.mortgageValue}`}
                  </span>
                </span>
              </div>

              {/* Property Rent Schedule */}
              {space.type === 'property' && space.rents && (
                <div className="pt-3 mt-1 border-t border-slate-200 space-y-1.5 font-mono">
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">Base Rent (Unimproved)</span>
                    <span className="font-bold">${space.rents[0]}</span>
                  </div>
                  <div className="flex justify-between text-amber-800">
                    <span className="font-sans font-semibold">Complete Color Group Rent</span>
                    <span className="font-bold">${space.rents[0] * 2}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">With 1 House</span>
                    <span>${space.rents[1]}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">With 2 Houses</span>
                    <span>${space.rents[2]}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">With 3 Houses</span>
                    <span>${space.rents[3]}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">With 4 Houses</span>
                    <span>${space.rents[4]}</span>
                  </div>
                  <div className="flex justify-between text-red-700 font-bold pt-0.5">
                    <span className="font-sans">With Hotel</span>
                    <span>${space.rents[5]}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-100 text-slate-600">
                    <span className="font-sans">House / Hotel Cost</span>
                    <span className="font-bold">${space.houseCost} each</span>
                  </div>
                </div>
              )}

              {/* Railway Rent Schedule */}
              {space.type === 'railway' && (
                <div className="pt-3 mt-1 border-t border-slate-200 space-y-1.5 font-mono">
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">1 Terminal Owned</span>
                    <span className="font-bold">$25</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">2 Terminals Owned</span>
                    <span className="font-bold">$50</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">3 Terminals Owned</span>
                    <span className="font-bold">$100</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">4 Terminals Owned</span>
                    <span className="font-bold">$200</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Owner Actions */}
          {canManage && (
            <div className="pt-1 flex flex-wrap gap-2">
              {space.type === 'property' && (
                <>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'build_house', spaceIndex: space.index }, 'coin')}
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Home className="w-3.5 h-3.5" />
                    <span>Build House/Hotel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'sell_house', spaceIndex: space.index }, 'coin')}
                    className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Sell Building</span>
                  </button>
                </>
              )}
              {!ownership?.mortgaged ? (
                <button
                  type="button"
                  onClick={() => onAction({ type: 'mortgage_property', spaceIndex: space.index }, 'coin')}
                  className="px-3.5 py-2.5 rounded-xl border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold"
                >
                  Mortgage (+${space.mortgageValue})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onAction({ type: 'unmortgage_property', spaceIndex: space.index }, 'coin')}
                  className="px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold"
                >
                  Unmortgage (-${Math.ceil((space.mortgageValue || 0) * 1.1)})
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
