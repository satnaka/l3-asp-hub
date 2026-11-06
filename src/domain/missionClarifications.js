// Explicit user corrections are separate from the unedited workbook/PDF catalogue.
export const missionClarifications = {
  1533: {
    label: '3A1 PF2 ↔ 3B2 PF1',
    description: '3A1 PF2 ↔ 3B2 PF1 · P02 → P01 at 3A1 · P05 → P06 at 3B2',
    source: 'User training · DID 1533 · 6 November 2026',
    note: 'Start at 3A1 PF2, use P02 → P01 to reach Track 1, continue to 3B2 PF1, turn back via P05 → P06 onto Track 2, and return to 3A1 PF2. Repeat the loop.',
    sourceDifference: 'The user confirmed the starting platform as 3A1 PF2. Workbook row 23 says PL1/PF1 at 3A1; its P02/P01 and P05/P06 point pairs agree. The original workbook and ASP passenger-service wording are retained separately.',
  },
  1536: {
    label: '3A1 PF2 ↔ 3K1 PF2',
    description: '3A1 PF2 ↔ 3K1 PF2 · P02 → P01 at 3A1 · P29 → P24 at 3K1',
    source: 'User training · DID 1536 · 6 November 2026',
    note: 'Start at 3A1 PF2, use P02 → P01 to reach Track 1, cross P29 → P24 onto Track 2 before 3K1 PF2, then return on Track 2 to 3A1 PF2. Repeat the loop.',
    sourceDifference: 'The user confirmed 3A1 PF2 and the train turnback at 3K1 PF2 via P29/P24. Workbook row 26 starts at 3A1 PL1; ASP 22 names 3J2 in its service wording and 3K1 PF2 in its DID instruction. Preserve those source records and show ASP 22 with Modification. The passenger-service limit remains to be confirmed separately.',
  },
  1568: {
    label: '3A1 PF1 ↔ 3G1 PF2',
    description: '3A1 PF1 ↔ 3G1 PF2 · P23 → P18 at 3G1 · Return via P04 → P03 at 3A1',
    source: 'User training · DID 1568 · 6 November 2026',
    note: 'Start at 3A1 PF1 on Track 1, cross P23 → P18 onto Track 2 before 3G1 PF2, then return on Track 2 via P04 → P03 to 3A1 PF1. Repeat the loop.',
    sourceDifference: 'The user explicitly corrected the initial P02/P03 return wording to P04 → P03, the 3A1 front crossover. Workbook row 58 names the front crossovers at 3A1 and 3G1; the user supplies the exact point sequence. The original workbook is retained.',
  },
  1569: {
    label: '3A1 PF2 ↔ 3G1 PF2',
    description: '3A1 PF2 ↔ 3G1 PF2 · P02 → P01 at 3A1 · P23 → P18 at 3G1',
    source: 'User training · DID 1569 · 6 November 2026',
    note: 'Start at 3A1 PF2, use P02 → P01 to reach Track 1, cross P23 → P18 onto Track 2 before 3G1 PF2, then return on Track 2 to 3A1 PF2. Repeat the loop.',
    sourceDifference: 'The user confirmed 3A1 PF2 and P23 → P18 for DID 1569. Workbook row 59 names 3A1 PL1; ASP 19, page 22, prints P18/P22. The original sources are retained, and ASP 19 is shown with Modification using the confirmed movement. Unresolved 3G1 missions are unchanged.',
  },
  1616: {
    label: '3F1 PF2 ↔ 3K1 PF2',
    description: '3F1 Track 2 ↔ 3K1 Track 2 · P16 → P17 Front Crossover · P31 → P26 Rear Crossover',
    source: 'User training · DID 1616 · 6 November 2026',
    note: 'Depart 3F1 Track 2 via P16 → P17 onto Track 1. Continue to 3K1, cross P31 → P26 onto Track 2, and return to 3F1 Track 2. Repeat the loop.',
    sourceDifference: 'The user confirmed DID 1616, correcting an earlier reference to DID 1611. P16/P17 agrees with ASP 12, page 15, and supersedes the P14/P15 pair printed for DID 1616 in ASP 07 and ASP 11. The original source records and DID 1611 are unchanged.',
  },
  1620: {
    label: '3J1 PF2 ↔ 3K1 PF2',
    description: '3J1 PF2 ↔ 3K1 PF2 · P22 → P27 at 3J1 · P31 → P26 at 3K1',
    source: 'User training · DID 1620 · 6 November 2026',
    note: 'Start at 3J1 PF2, use P22 → P27 to reach Track 1, continue to 3K1 and cross P31 → P26 onto Track 2. Return through 3K1 PF2 to 3J1 PF2 and repeat the loop.',
    sourceDifference: 'Workbook row 109 names 3J1 PL2 to 3K1 PL2 via the 3K1 rear crossover but omits the 3J1 point pair. The user confirms P22/P27 at 3J1 and P31/P26 at 3K1. Preserve the original workbook; DID 1619 remains the separate P29/P24 variant.',
  },
};

export const missionDescription = record => missionClarifications[record.id]?.description ?? record.description;
