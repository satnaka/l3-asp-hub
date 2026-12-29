// Display only. A shared TP key can complete more than one pair.
const shelters = [
  { id: '3N1', keys: [1, 2] },
  { id: '3N2', keys: [2, 3] },
  { id: '3N3', keys: [3, 4] },
  { id: '3N4', keys: [12, 13] },
  { id: '3N5', keys: [13, 14] },
];

export function indicatedShelters(tp) {
  return shelters.filter(({ keys }) => keys.every(key => tp.includes(key)));
}
