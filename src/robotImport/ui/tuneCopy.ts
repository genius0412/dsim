/**
 * The practice-tuning words, in a file of their own: the robot builder shows the same fields for a
 * sandbox robot (`src/ui/SandboxRows.tsx`) and is in the main chunk, where the importer's `copy.ts` is not.
 */
export const TUNE_COPY = {
  hint: 'Set these to match your real robot. They play in solo practice, Free drive and the test drive; online rooms use the calculated numbers.',
  calculated: 'Calculated',
  reset: 'Reset',
  resetAria: (label: string) => `Reset ${label.toLowerCase()} to the calculated number`,
  resetAll: 'Reset all to calculated',
  fields: {
    topSpeed: { label: 'Top speed', unit: 'in/s' },
    accel: { label: 'Acceleration', unit: 'in/s²' },
    turnRate: { label: 'Turn rate', unit: '°/s' },
    aimTurn: { label: 'Aim turn rate', unit: '°/s' },
    shotInterval: { label: 'Time between shots', unit: 's' },
    spinUp: { label: 'Flywheel spin-up', unit: 'rpm/s' },
    intakeTime: { label: 'Intake time', unit: '×' },
    reload: { label: 'Reload', unit: 's' },
    turretSlew: { label: 'Turret speed', unit: '°/s' },
    rampDeployS: { label: 'Ramp swing', unit: 's' },
    shotSpeed: { label: 'Top shot speed', unit: 'in/s' },
  },
} as const;
