// Explicit user corrections are separate from the unedited workbook/PDF catalogue.
export const missionClarifications = {
  1533: {
    label: '3A1 PF2 ↔ 3B2 PF1',
    description: '3A1 PF2 ↔ 3B2 PF1 · P02 → P01 at 3A1 · P05 → P06 at 3B2',
    source: 'User training · DID 1533 · 6 November 2026',
    note: 'Start at 3A1 PF2, use P02 → P01 to reach Track 1, continue to 3B2 PF1, turn back via P05 → P06 onto Track 2, and return to 3A1 PF2. Repeat the loop.',
    sourceDifference: 'The user confirmed the starting platform as 3A1 PF2. Workbook row 23 says PL1/PF1 at 3A1; its P02/P01 and P05/P06 point pairs agree. The original workbook and ASP passenger-service wording are retained separately.',
  },
  1616: {
    label: '3F1 PF2 ↔ 3K1 PF2',
    description: '3F1 Track 2 ↔ 3K1 Track 2 · P16 → P17 Front Crossover · P31 → P26 Rear Crossover',
    source: 'User training · DID 1616 · 6 November 2026',
    note: 'Depart 3F1 Track 2 via P16 → P17 onto Track 1. Continue to 3K1, cross P31 → P26 onto Track 2, and return to 3F1 Track 2. Repeat the loop.',
    sourceDifference: 'The user confirmed DID 1616, correcting an earlier reference to DID 1611. P16/P17 agrees with ASP 12, page 15, and supersedes the P14/P15 pair printed for DID 1616 in ASP 07 and ASP 11. The original source records and DID 1611 are unchanged.',
  },
};

export const missionDescription = record => missionClarifications[record.id]?.description ?? record.description;
