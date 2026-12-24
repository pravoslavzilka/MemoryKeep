export interface DateFieldProps {
  /** "YYYY-MM-DD", or '' for none. */
  value: string;
  onChange: (value: string) => void;
  /** Spoken label (screen readers, tests). */
  label: string;
  /** Earliest / latest selectable day ("YYYY-MM-DD"). */
  min?: string;
  max?: string;
  /** Show a × to clear the value. */
  clearable?: boolean;
}

export interface TimeFieldProps {
  /** "HH:MM" (24 h), or '' for none. */
  value: string;
  onChange: (value: string) => void;
  label: string;
}

export interface OffsetFieldProps {
  /** "+02:00" */
  value: string;
  onChange: (value: string) => void;
  label: string;
}

/** Common UTC offsets, as "+02:00". */
export const OFFSETS: string[] = [
  -720, -660, -600, -570, -540, -480, -420, -360, -300, -240, -210, -180, -120, -60, 0, 60, 120, 180, 210, 240, 270, 300, 330, 345, 360,
  390, 420, 480, 525, 540, 570, 600, 630, 660, 720, 765, 780, 840,
].map((m) => {
  const a = Math.abs(m);
  return `${m < 0 ? '-' : '+'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
});
