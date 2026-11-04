// Format interface titles only. Source quotations, descriptions and user-entered names stay verbatim.
const acronyms = new Set(['ASP', 'DID', 'RA', 'TP', 'UTO', 'MAZ', 'EPAF', 'GIF', 'PDF', 'MP', 'LP', 'PF', 'PL', 'SH', 'REV', 'REVRT']);
const minorWords = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'via', 'with']);

export function aspLabel(result) {
  if (!result.aspNumber) return '';
  return 'ASP ' + String(result.aspNumber).padStart(2, '0') + (result.aspModified ? ' with Modification' : '');
}

export function titleCase(value = '') {
  const text = String(value);
  return text.replace(/[A-Za-z0-9]+/g, (word, offset) => {
    if (word.toLowerCase() === 'beui') return 'beUI';
    if (acronyms.has(word.toUpperCase()) || /\d/.test(word)) return word.toUpperCase();
    const lower = word.toLowerCase();
    const startsPhrase = !offset || /[·:—/]\s*$/.test(text.slice(0, offset));
    if (!startsPhrase && offset + word.length !== text.length && minorWords.has(lower)) return lower;
    return lower[0].toUpperCase() + lower.slice(1);
  });
}
