/** Skills that receive "applied" credit when a practical performance succeeds. */
export const APPLICATION_TARGETS: Record<string, string[]> = {
  'sight-singing': ['A.treble', 'A.keysig', 'A.accidentals', 'A.patterns', 'D.intervals', 'D.degrees', 'C.intervals', 'C.degrees', 'E.solfege', 'B.simple', 'B.values', 'B.dotted', 'B.compound', 'E.audiation'],
  unaccompanied: ['C.pitchmatch', 'C.production', 'E.startpitch'],
  'harmony-part': ['C.intervals.harmonic', 'D.voiceleading', 'D.triads', 'A.choral'],
  audiation: ['D.intervals', 'D.degrees'],
};
