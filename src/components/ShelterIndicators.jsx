import { useRef } from 'react';
import { useInView, useReducedMotion } from 'motion/react';
import { Warehouse, Zap } from 'lucide-react';
import { indicatedShelters } from '../domain/tpShelters.js';
import { LiveFlowTile } from './beui/premium/bento-showcase/live-flow-tile';
import './ShelterIndicators.css';

const tpLabel = key => 'TP' + String(key).padStart(2, '0');

export function ShelterIndicators({ tp }) {
  const panel = useRef(null);
  const visible = useInView(panel);
  const reduceMotion = useReducedMotion();
  const shelters = indicatedShelters(tp);

  return (
    <div ref={panel} className="si-shelters" role="status" aria-label="Shelter indicators" aria-atomic="true">
      {shelters.map(({ id, keys }) => (
        <div key={id} role="img" aria-label={`${id} shelter, ${keys.map(tpLabel).join(' and ')} active`}>
          <LiveFlowTile paired active={visible && !reduceMotion}
            sources={keys.map(key => ({ id: tpLabel(key), label: tpLabel(key), icon: Zap }))}
            hubLabel={<><Warehouse size={16} aria-hidden/>{id} Shelter</>}/>
        </div>
      ))}
    </div>
  );
}
