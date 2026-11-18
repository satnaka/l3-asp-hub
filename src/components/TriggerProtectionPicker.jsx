import { AREAS } from '../domain/network.js';
import './TriggerProtectionPicker.css';

export default function TriggerProtectionPicker({ scenario, onToggle }) {
  function choose(event) {
    const [family, id] = event.target.value.split(':');
    onToggle(family, Number(id));
  }

  return <select className="trigger-protection-picker" aria-label="Add or remove an RA or TP key" value="" onChange={choose}>
    <option value="" disabled>RA / TP</option>
    {['ra', 'tp'].map(family => (
      <optgroup key={family} label={family === 'ra' ? 'Running Authorization' : 'Traction Power'}>
        {AREAS[family].map(({ id, stations }) => {
          const endpoints = stations.length > 1 ? [stations[0], stations.at(-1)] : stations;
          const label = [family.toUpperCase() + id, endpoints.join(' – ')].filter(Boolean).join(' · ');
          return <option key={id} value={family + ':' + id}>
            {scenario[family].includes(id) ? label + ' (selected)' : label}
          </option>;
        })}
      </optgroup>
    ))}
  </select>;
}
