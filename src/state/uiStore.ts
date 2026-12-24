import { create } from 'zustand';

import type { ISODate, UUID } from '@/domain/types';

/** UI-only state (never persisted, never data). */
interface UiState {
  /** Home map filters. */
  years: number[];
  personIds: UUID[];
  toggleYear(y: number): void;
  togglePerson(id: UUID): void;
  clearFilters(): void;

  /** Trip screen: day the map is focused on (null = whole trip). */
  focusedDay: ISODate | null;
  setFocusedDay(day: ISODate | null): void;

  /** Widths of resizable panels (by name), kept while the app is open. */
  panelWidths: Record<string, number>;
  setPanelWidth(name: string, width: number): void;
}

const toggle = <T>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export const useUi = create<UiState>((set) => ({
  years: [],
  personIds: [],
  toggleYear: (y) => set((s) => ({ years: toggle(s.years, y) })),
  togglePerson: (id) => set((s) => ({ personIds: toggle(s.personIds, id) })),
  clearFilters: () => set({ years: [], personIds: [] }),
  focusedDay: null,
  setFocusedDay: (day) => set({ focusedDay: day }),
  panelWidths: {},
  setPanelWidth: (name, width) => set((s) => ({ panelWidths: { ...s.panelWidths, [name]: width } })),
}));
