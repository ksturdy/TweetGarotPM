require('dotenv').config();
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const uid = () => Math.random().toString(36).slice(2, 10);

const newSummary = {
  meeting_notes: '',
  punch_list_status: '1 Item Remaining',

  uncontrollable_issues: [
    { id: uid(), item: 'Trench Drain Color Issue', explanation: "Miss on Zurn's end with Ferguson. Mitigated by writing an RFI and getting acceptance of the wrong color. No paper trail wrong on our end — solely Zurn's miss." },
    { id: uid(), item: 'Sump Pump Pit Location', explanation: 'Layout busts with Miron caused issues with the sump pump pit location.' },
    { id: uid(), item: 'Missing Sump Pump Controller', explanation: "Someone falsely removed the existing sump pump controller — not our team. We were roped into splitting the cost of a new one to be 'team players' even though it was not our fault." },
    { id: uid(), item: "Miron's Scaffolding Negotiations", explanation: "Ended up paying $13K unforeseen. Need to be more clear in proposal letters. Be more explicit about what is and isn't included." },
    { id: uid(), item: 'Last Minute Owner Changes', explanation: 'Changes were being dished out way too late in construction causing rework for all trades and extensive change orders. Posed extreme inefficiencies and scrambling.' },
    { id: uid(), item: "Architect's Demolition Drawings", explanation: 'Demo drawings did not account for new components to be placed back in, resulting in many RFIs for clarification.' },
    { id: uid(), item: 'Two Superintendents Never on Same Page', explanation: 'No coordination between night shift and day shift coverage — caused lots of unnecessary back and forth.' },
    { id: uid(), item: 'Inaccurate Remodel Plans', explanation: 'Plans were not accurately representing existing items within the space. We were also not allowed to investigate spaces prior to starting.' },
    { id: uid(), item: 'Pump Pit Discrepancy', explanation: 'Plans showed a poured pit vs. a bought pit — wrote an RFI to get this cleared up.' },
    { id: uid(), item: 'Owner Vendor Coordination', explanation: "Packer's lint trap vendor had poor communication and missed components. Air compressor not relayed to project team resulted in last-minute changes and RFIs. Push GC harder for early owner vendor coordination at project kickoff." },
    { id: uid(), item: 'Architectural vs. Plumbing Drawing Contradictions', explanation: 'Contradictions impacted procurement and quantities of fixtures, resulting in more RFIs.' },
    { id: uid(), item: 'Filter for Steam Rooms', explanation: "Pushed onto our team even though not in scope. Fought too hard for something we should never have paid for. No accountability from Packer's rep — no concrete backup to his claims." },
    { id: uid(), item: 'Difficult Owner Representative', explanation: 'Needed to lay the hammer down more. Missed the opportunity to be more aggressive. The amount of back and forth was excessive — need a firmer hand with this type of representative in future projects.' },
  ],

  safety_discussion: [
    { id: uid(), item: 'Demolition Around Pools', explanation: 'Poorly planned by the GC. Many safety visits. Kevin was on top of this and helped navigate this portion of the project well.' },
    { id: uid(), item: 'Dust Mitigation', explanation: 'Constant battle with Miron on ownership of dust mitigation between all trades.' },
    { id: uid(), item: 'Block Wall Demo', explanation: 'Poorly guarded by Miron. Kevin called a stand-down to force them to fix the unsafe conditions — great response.' },
    { id: uid(), item: 'Pool Pit Demolition', explanation: "GC turned a blind eye. Scissor lifts working above with concerns of caving into the pit. GC should have planned the space better, air monitored it, and held more accountability for other subs in the area." },
  ],

  schedule_procurement: [
    { id: uid(), item: 'Minor Internal Procurement Misses', explanation: 'Some minor misses internally — nothing worth noting externally.' },
    { id: uid(), item: 'Off-Season Timeline Factor', explanation: 'Tight timeline with off-season work is always a challenge. Need to put a larger factor on off-season work in future estimates and bids.' },
    { id: uid(), item: 'Second Shift Language in Proposals', explanation: 'Need to be specific in proposal letters on second shift work so it is explicit and covers our end of the bargain.' },
  ],

  logistics: [
    { id: uid(), item: 'Cold Pool Chillers & Heat Exchangers', explanation: "Difficult work placing all the cold pool chillers and heat exchangers in a 4-foot tall pit." },
    { id: uid(), item: 'Dryer Manufacturer / Owner Vendor Coordination', explanation: 'Issues with owner vendor (dryer manufacturer) coordination for exhaust ducts. Owner vendors need to be engaged early on every project — always a miss on drawings for these items.' },
    { id: uid(), item: 'GC-Forced Night Shift', explanation: "GC forced night shift when MEP trades did not have enough work to be productive. Poor planning on the GC's part." },
    { id: uid(), item: 'Pool Chiller Coordination with Neauman', explanation: 'Large grey area between our team and Neauman on the pool chillers. Lots of RFIs and coordination issues working in the pit.' },
  ],

  virtual_construction: [
    { id: uid(), item: 'Remodel Modeling Limitations', explanation: 'Cannot fully model remodel jobs and with a tight timeline it never works to its full potential — always a challenge on these project types.' },
    { id: uid(), item: 'Sheet Metal Transitions', explanation: 'Posed a challenge — details got missed. Two personnel turnovers on this project contributed to the issues.' },
    { id: uid(), item: 'Key Notes Dismissed on Sheets', explanation: 'Key notes were dismissed on some sheets and resulted in misses for fabrication. Foremen like to see key notes transferred to install sheets. Note: paperless application was not used on this job — it was too new at the time.' },
  ],

  tool_crib: [
    { id: uid(), item: 'Over $45K in Extra Tool Charges', explanation: 'Went way over on tools. Too many tool conversations for returns resulted in overcharging our cost buckets. Needs much closer monitoring throughout the project.' },
  ],

  estimating: [
    { id: uid(), item: 'FRP Duct', explanation: 'Large miss on all parties — estimating, field, and procurement.' },
    { id: uid(), item: 'Existing Conditions Factor', explanation: 'Difficult to estimate something without knowing what is truly there. Need to increase the factor applied to remodel jobs across the board.' },
    { id: uid(), item: 'Aluminum Duct over Pools', explanation: 'Needed to be galvanized — keynotes were missed during estimating.' },
    { id: uid(), item: 'Keynotes Not Taken Into Account', explanation: 'Keynotes in general were not factored into the estimate. Recurring issue that caused rework and additional costs.' },
  ],

  warranty_service: [
    { id: uid(), item: 'Minor Post-Turnover Requests', explanation: 'Minor service requests after turnover — nothing significant to note.' },
  ],

  cost_contract_review: [
    { id: uid(), item: 'Change Order Fighting', explanation: "Had to fight tooth and nail for even the most black and white issues. The amount of wasted PM management time was a huge loss — eats up PM capacity to the point where managing other projects was barely possible." },
  ],
};

pool.query(
  'UPDATE post_job_meeting SET project_summary = $1, updated_at = NOW() WHERE project_id = 6122',
  [JSON.stringify(newSummary)]
).then(r => {
  console.log('Updated rows:', r.rowCount);
  pool.end();
}).catch(e => {
  console.error(e.message);
  pool.end();
});
