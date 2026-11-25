import { ActionButton } from './ProUI';
import { MorphicTooltip } from './beui/premium/morphic-tooltip';

const actionHints = {
  'new-scenario':'Start a blank diagram and select its conditions.',
  'add-trigger':'Choose another set of conditions that suggests this ASP.',
  'save-scenario':'Save this scenario and its train movements to the unpublished library.',
  'save-trigger':'Save these trigger conditions to the same ASP.',
};

export function ScenarioActionButton({ action, signedIn=true, hint=actionHints[action], side, ...props }) {
  const button = <ActionButton {...props} data-tour={signedIn ? action : undefined} aria-description={signedIn ? hint : undefined}/>;
  return signedIn
    ? <MorphicTooltip content={hint} side={side} contentClassName="scenario-action-hint">{button}</MorphicTooltip>
    : button;
}
