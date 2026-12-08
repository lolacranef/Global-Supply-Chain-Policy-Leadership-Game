// The enforcement operations, by kind. Each kind has several puzzles; a player sees every puzzle
// of a kind before any repeats, and never the same one twice running.

import { customsOp } from './customs.js';
import { containersOp } from './containers.js';
import { labtestOp } from './labtest.js';
import { ownershipOp } from './ownership.js';
import { shipmentsOp } from './shipments.js';
import { networkOp } from './network.js';
import { shuffle } from './common.js';

const VARIANTS = {
  customs: [
    { id: 'documents', run: customsOp, icon: 'doc', title: 'Customs document check',
      intro: (c) => `Your ban is only as strong as its enforcement. Compare ${c} shipment declarations with the verified record and flag falsified fields. Every miss lets banned goods leak through.` },
    { id: 'containers', run: containersOp, icon: 'doc', title: 'Container risk targeting',
      intro: (c) => `You can't open every box. Read the risk indicators on eight ${c} containers and choose which few to inspect. Every banned box you skip gets through.` },
    { id: 'lab', run: labtestOp, icon: 'intel', title: 'Lab origin test',
      intro: (c) => `Paperwork can lie; the material can't. Match seized ${c} samples to their true origin by their isotope and trace-element fingerprints.` },
  ],
  ownership: [
    { id: 'owners', run: ownershipOp, icon: 'network', title: 'Beneficial-ownership trace',
      intro: (c) => `Map the ${c} supply chain by tracing who really controls a supplier, through nominees, trusts, golden shares and family blocs. A clean trace maps the chain to the mine.` },
    { id: 'shipments', run: shipmentsOp, icon: 'ship', title: 'Mass-balance trace',
      intro: (c) => `Follow one lot of ${c} material upstream through the plants that made it, matching deliveries by material, timing and yield.` },
    { id: 'network', run: networkOp, icon: 'network', title: 'Front-company network',
      intro: (c) => `A flagged ${c} producer keeps selling under new names. Compare registry records and expose its front companies.` },
  ],
};

const queue = {};
let last = {};

/** The next puzzle for an operation kind. */
export function nextOp(kind) {
  const list = VARIANTS[kind] ?? VARIANTS.ownership;
  if (!queue[kind]?.length) {
    queue[kind] = shuffle(list);
    // Don't start the new cycle with the puzzle that just ended the last one.
    if (queue[kind][0].id === last[kind] && queue[kind].length > 1) queue[kind].push(queue[kind].shift());
  }
  const v = queue[kind].shift();
  last[kind] = v.id;
  return v;
}
