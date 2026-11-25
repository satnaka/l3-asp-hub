// Letter codes refer to moving services in this view, including same-color shuttles.
export function trainMarkerCode(index) {
  let code = '';
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) {
    code = String.fromCharCode(65 + (value - 1) % 26) + code;
  }
  return code;
}

export const MARKER_HEIGHT = 15;
export const MARKER_CENTER_Y = -22;
export const markerWidth = code => Math.max(MARKER_HEIGHT, code.length * 8 + 6);
