// Explicit user corrections are separate from the unedited workbook/PDF catalogue.
export const missionClarifications = {
  1616: {
    label: '3F1 PF2 ↔ 3K1 PF2',
    description: '3F1 Track 2 ↔ 3K1 Track 2 · P16 → P17 Front Crossover · P31 → P26 Rear Crossover',
    source: 'User training · DID 1616 · 6 November 2026',
    note: 'Depart 3F1 Track 2 via P16 → P17 onto Track 1. Continue to 3K1, cross P31 → P26 onto Track 2, and return to 3F1 Track 2. Repeat the loop.',
    sourceDifference: 'The user confirmed DID 1616, correcting an earlier reference to DID 1611. P16/P17 agrees with ASP 12, page 15, and supersedes the P14/P15 pair printed for DID 1616 in ASP 07 and ASP 11. The original source records and DID 1611 are unchanged.',
  },
};

export const missionDescription = record => missionClarifications[record.id]?.description ?? record.description;
